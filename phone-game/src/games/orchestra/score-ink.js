const INK = '#281c17';
const STAFF = '#756051';
const SERIF = 'Georgia, "Malgun Gothic", serif';

export function line(g, x, y, xx, yy, paint, width = 1) {
  g.strokeStyle = paint;
  g.lineWidth = width;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(xx, yy);
  g.stroke();
}

export function lettering(g, text, x, y, size, fill = INK, align = 'left', weight = 700) {
  g.font = weight + ' ' + size + 'px ' + SERIF;
  g.textBaseline = 'middle';
  g.textAlign = align;
  g.fillStyle = fill;
  g.fillText(text, x, y);
}

export function gradient(g, x, y, xx, yy, colors) {
  const paint = g.createLinearGradient(x, y, xx, yy);
  colors.forEach((color, i) => paint.addColorStop(i / (colors.length - 1), color));
  return paint;
}

export function box(g, x, y, width, height, radius, fill) {
  g.fillStyle = fill;
  g.beginPath();
  g.roundRect(x, y, width, height, radius);
  g.fill();
}

let grain;
export function paper(g, x, y, w, h, r = 6) {
  if (!grain) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 96;
    const ink = tile.getContext('2d');
    let n = 923;
    for (let i = 0; i < 1400; i++) {
      n = (n * 16807) % 2147483647;
      ink.fillStyle = i % 3 ? 'rgba(125,81,46,.055)' : 'rgba(255,255,255,.35)';
      ink.fillRect(n % 96, (n >> 9) % 96, i % 4 ? 1 : 2, 1);
    }
    grain = tile;
  }
  box(g, x, y, w, h, r, gradient(g, x, y, x + w * .75, y + h, ['#fff3d7', '#f7e9cb', '#ecd6ad']));
  g.save();
  g.translate(x, y);
  box(g, 0, 0, w, h, r, g.createPattern(grain, 'repeat'));
  g.restore();
}

function clef(g, x, y, s, drum) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  if (drum) {
    g.fillStyle = INK;
    g.fillRect(-1, -6.5, .72, 5);
    g.fillRect(.65, -6.5, .72, 5);
  } else {
    g.strokeStyle = INK;
    g.lineWidth = .43;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-.6, -2.3);
    g.bezierCurveTo(-2.6, -4.1, -.1, -6.3, 1.6, -4.9);
    g.bezierCurveTo(3.8, -2.3, -.7, -.3, -2.5, -2);
    g.bezierCurveTo(-5.6, -5.3, 1.4, -8.4, 1.3, -10.8);
    g.bezierCurveTo(1.3, -14, -.4, -12.4, -.25, -9.3);
    g.lineTo(1.1, .25);
    g.bezierCurveTo(1.5, 3.5, -2, 3.25, -1.8, 1.3);
    g.stroke();
    g.fillStyle = INK;
    g.beginPath();
    g.ellipse(-1.65, 1.55, .85, .72, .25, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

export function strumMark(g, dir, x, y, s, paint) {
  const down = dir === 'D';
  g.strokeStyle = paint;
  g.lineWidth = s * .24;
  g.beginPath();
  g.moveTo(x - s * .66, y + (down ? s * .48 : -s * .54));
  if (down) g.lineTo(x - s * .66, y - s * .54);
  else g.lineTo(x, y + s * .55);
  if (down) g.lineTo(x + s * .66, y - s * .54);
  g.lineTo(x + s * .66, y + (down ? s * .48 : -s * .54));
  g.stroke();
}

function rest(g, event, x, y, s, paint) {
  g.fillStyle = paint;
  g.strokeStyle = paint;
  g.lineWidth = s * .28;
  if (event.denominator <= 2) {
    g.fillRect(x - s, y + (event.denominator === 1 ? -6 : -4.7) * s, s * 2, s * .69);
  } else if (event.denominator === 4) {
    g.beginPath();
    g.moveTo(x - s * .42, y - 6.9 * s);
    g.lineTo(x + s * .61, y - 5 * s);
    g.lineTo(x - s * .36, y - 4.1 * s);
    g.lineTo(x + s * .43, y - 2.55 * s);
    g.quadraticCurveTo(x - s * 1.3, y - 3.45 * s, x - s * .42, y - 1.7 * s);
    g.stroke();
  } else {
    line(g, x + s * .6, y - 5.55 * s, x - s * .28, y - 2.7 * s, paint, s * .23);
    for (let i = 0; i < Math.log2(event.denominator / 4); i++) {
      g.beginPath();
      g.arc(x - s * .46 - i * s * .21, y - 5.23 * s + i * s * .88, s * .43, 0, Math.PI * 2);
      g.fill();
    }
  }
}

function headColor(head, state, beat, spb, color, computer) {
  const result = state?.[head.note.i];
  if (result === 1) return color;
  if (result === 2) return '#992b37';
  if (head.note.auto || computer) return Math.abs(beat * spb - head.note.t) < .15 ? '#816032' : '#7d6e5d';
  return INK;
}

function dot(g, x, y, r, color) {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}

const spanOf = (event) => {
  const steps = event.heads.map(({ step }) => step);
  return [Math.min(...steps), Math.max(...steps)];
};

function hitBurst(g, x, y, age, grade, color, scale) {
  const perfect = grade === 'perfect';
  const progress = age / (perfect ? .42 : .30);
  if (progress < 0 || progress >= 1 || grade === 'auto') return;
  const miss = grade === 'miss';
  g.save();
  g.globalAlpha = perfect ? Math.min(1, (1 - progress) * 1.35) : (1 - progress) * .72;
  const radius = scale * (1.55 + (perfect ? 2.8 : 1.8) * progress);
  const paint = miss ? '#856c78' : perfect ? '#92501f' : color;
  g.strokeStyle = paint;
  g.lineWidth = scale * (perfect ? .46 : .17);
  g.beginPath(); g.arc(x, y, radius, 0, Math.PI * 2); g.stroke();
  if (perfect) {
    g.strokeStyle = '#ffd576';
    g.lineWidth = scale * .25;
    g.stroke();
  }
  for (let i = 0; i < (perfect ? 6 : 4); i++) {
    const angle = i * Math.PI / (perfect ? 3 : 2) + .21;
    const gap = scale * (2.4 + progress * (perfect ? 4 : 2.8));
    const px = x + Math.cos(angle) * gap;
    const py = y + Math.sin(angle) * gap;
    if (perfect) {
      const size = scale * (1.02 - .45 * progress);
      g.beginPath();
      g.moveTo(px, py - size); g.lineTo(px + size * .65, py);
      g.lineTo(px, py + size); g.lineTo(px - size * .65, py); g.closePath();
      g.fillStyle = '#ffe186';
      g.strokeStyle = '#9e5723';
      g.lineWidth = scale * .13;
      g.fill();
      g.stroke();
    } else dot(g, px, py, scale * .19, paint);
  }
  g.restore();
}

function drawMeasure(g, measure, layout) {
  const { xAt, y, s, state, beat, spb, color, computer, yForMark, meter, instrument, minHead, action, now } = layout;
  const stems = new Map();
  for (const group of measure.beams) {
    const steps = group.flatMap(spanOf);
    const low = Math.min(...steps);
    const high = Math.max(...steps);
    const up = instrument === 'drum' || (instrument === 'guitar' ? high < 8 : high + low < 8);
    const end = up ? high + 5.9 : low - 5.9;
    const first = xAt(group[0].at) + (up ? .79 : -.79) * s;
    const last = xAt(group.at(-1).at) + (up ? .79 : -.79) * s;
    const firstY = y - end * s;
    const lastY = firstY + Math.sign(spanOf(group[0])[0] - spanOf(group.at(-1))[0]) * .85 * s;
    line(g, first, firstY, last, lastY, INK, s * .51);
    for (const [i, event] of group.entries()) {
      const x = xAt(event.at) + (up ? .79 : -.79) * s;
      const endY = firstY + (lastY - firstY) * (x - first) / (last - first);
      stems.set(event, { up, endY });
      for (let level = 2; level <= Math.log2(event.denominator / 4); level++) {
        const next = group[i + 1];
        const prev = group[i - 1];
        const dx = next?.denominator >= 4 * 2 ** level ? xAt(next.at) - xAt(event.at)
          : prev?.denominator >= 4 * 2 ** level ? 0 : (i === 0 ? 1 : -1) * s * 1.25;
        const beamY = endY + (level - 1) * (up ? .78 : -.78) * s;
        if (dx) line(g, x, beamY, x + dx, beamY + dx * (lastY - firstY) / (last - first), INK, s * .46);
      }
    }
  }
  for (const event of measure.events) {
    const x = xAt(event.fullRest ? meter / 2 - .35 : event.at);
    if (event.rest) {
      rest(g, event, x, y, s, '#584b3e');
      if (event.dots) dot(g, x + s * 1.65, y - 3.6 * s, s * .23, INK);
      continue;
    }
    const [low, high] = spanOf(event);
    const beam = stems.get(event);
    const up = beam?.up ?? (instrument === 'drum' || (instrument === 'guitar' ? high < 8 : high + low < 8));
    const stemX = x + (up ? .79 : -.79) * s;
    const endY = beam?.endY ?? y - (up ? high + 5.75 : low - 5.75) * s;
    const stemColor = headColor(event.heads[0], state, beat, spb, color, computer);
    for (let step = -2; step >= low; step -= 2) line(g, x - 1.48 * s, y - step * s, x + 1.52 * s, y - step * s, STAFF, s * .17);
    for (let step = 10; step <= high; step += 2) line(g, x - 1.48 * s, y - step * s, x + 1.52 * s, y - step * s, STAFF, s * .17);
    if (event.denominator > 1) line(g, stemX, y - (up ? low : high) * s, stemX, endY, stemColor, s * .2);
    if (!beam && event.denominator > 4) {
      for (let i = 0; i < Math.log2(event.denominator / 4); i++) {
        const side = up ? 1 : -1;
        const fy = endY + i * s * side;
        g.fillStyle = stemColor;
        g.beginPath(); g.moveTo(stemX, fy);
        g.bezierCurveTo(stemX + s * .35, fy + side * s * 1.05, stemX + s * 2.5, fy + side * s * 1.45, stemX + s * 1.6, fy + side * s * 3.2);
        g.quadraticCurveTo(stemX + s * 1.6, fy + side * s * 2.1, stemX, fy + side * s * 1.18);
        g.fill();
      }
    }
    const heads = [...event.heads].sort((a, b) => a.step - b.step);
    let shifted = false;
    let lastMark = -Infinity;
    let column = 0;
    let burst;
    heads.forEach((head, i) => {
      shifted = !shifted && head.step - heads[i - 1]?.step === 1;
      const late = beat * spb - head.note.t;
      const missed = state?.[head.note.i] === 2;
      const shake = missed && late > 0 && late < .42 ? Math.sin(late * 93) * (.42 - late) * s : 0;
      const hx = x + (shifted ? (up ? 1.57 : -1.57) * s : 0) + shake;
      const hy = y - head.step * s;
      const headWidth = Math.max(minHead, (event.denominator === 1 ? 1.13 : .96) * s);
      const ink = headColor(head, state, beat, spb, color, computer);
      const result = state?.[head.note.i];
      if (result === 1) {
        g.globalAlpha = .28;
        box(g, hx - s * 1.46, hy - s * 1.05, s * 2.92, s * 2.1, s, ink);
        g.globalAlpha = 1;
      }
      if (head.mark) {
        column = head.step - lastMark < 5 ? column + 1 : 0;
        lettering(g, head.mark, x - s * (2 + column * 1.55), hy, s * 3.2, ink, 'center', 500);
        lastMark = head.step;
      }
      if (head.cross) {
        line(g, hx - Math.max(minHead, s * .77), hy - s * .73, hx + Math.max(minHead, s * .77), hy + s * .73, ink, s * .28);
        line(g, hx + Math.max(minHead, s * .77), hy - s * .73, hx - Math.max(minHead, s * .77), hy + s * .73, ink, s * .28);
      } else {
        g.fillStyle = g.strokeStyle = ink;
        g.lineWidth = s * .28;
        g.beginPath();
        g.ellipse(hx, hy, headWidth, .69 * s, event.denominator === 1 ? 0 : -.32, 0, Math.PI * 2);
        if (event.denominator <= 2) g.stroke(); else g.fill();
      }
      if (event.dots) dot(g, x + Math.max(headWidth + s * .56, s * (heads.some((other) => Math.abs(other.step - head.step) === 1) ? 3.12 : 1.76)),
        hy - (head.step % 2 === 0 ? s : 0), s * .26, ink);
      if (result === 1 && !head.cross && event.denominator > 2) {
        g.strokeStyle = '#3f25237d';
        g.lineWidth = s * .15;
        g.stroke();
      }
      if (result === 2) line(g, hx - s, hy + s * .9, hx + s * 1.1, hy - s * .88, '#992b37', s * .21);
      if (!event.continuation && action?.i === head.note.i) burst = { x: hx, y: hy, ink };
      if (event.tie) {
        const next = xAt(event.at + event.length);
        const ty = hy + (up ? 1 : -1) * s;
        g.strokeStyle = ink;
        g.lineWidth = s * .19;
        g.beginPath();
        g.moveTo(hx + s * .4, ty);
        g.quadraticCurveTo((hx + next) / 2, ty + (up ? 1.5 : -1.5) * s, next - s * .4, ty);
        g.stroke();
      }
    });
    if (burst) hitBurst(g, burst.x, burst.y, now - action.at, action.grade, burst.ink, s);
    if (event.dir) strumMark(g, event.dir, x, yForMark, s * .77, INK);
  }
}

function staffLines(g, x, right, y, s) {
  for (let i = 0; i < 5; i++) line(g, x, y - i * 2 * s, right, y - i * 2 * s, STAFF, s * .16);
}

function signature(g, x, y, s, meter, instrument, key) {
  const drum = instrument === 'drum';
  const sig = x + (5.1 + key.length * 1.52) * s;
  clef(g, x + 2.75 * s, y, s, drum);
  if (!drum) key.forEach(({ step }, i) => lettering(g, '♯', x + (5.45 + i * 1.52) * s, y - step * s, s * 3.22, INK, 'center', 500));
  lettering(g, meter, sig + 1.1 * s, y - 6 * s, 4.1 * s, INK, 'center');
  lettering(g, '4', sig + 1.1 * s, y - 2 * s, 4.1 * s, INK, 'center');
}

// 같은 박 위치를 네 오선과 지휘선에 써요.
export function staff(g, page, { x, right, y, s, meter, instrument, beat, spb, state, color, computer, numbers = false, minHead = 0 }) {
  // 드럼도 다른 악기와 세로줄 위치가 같아요.
  const firstBar = x + (8.7 + page[0].key.length * 1.52) * s;
  const measureW = (right - firstBar) / (page.length + .42 / meter);
  const beatW = measureW / meter;
  const playhead = firstBar + (beat - page[0].index * meter + .42) * beatW;
  if (beat >= page[0].index * meter && playhead <= right) box(g, playhead - beatW * .24, y - 9.5 * s, beatW * .48, 12 * s, 2, 'rgba(186,106,60,.10)');
  staffLines(g, x, right, y, s);
  signature(g, x, y, s, meter, instrument, page[0].key);

  for (const [i, measure] of page.entries()) {
    const left = firstBar + i * measureW;
    const xAt = (at) => left + (at + .42) * beatW;
    if (i) line(g, left, y - 8 * s, left, y, STAFF, s * .2);
    if (numbers) lettering(g, String(measure.index + 1), left + s * .4, y - 10.8 * s, s * 1.8, '#795846');
    const markY = y - 14.2 * s;
    if (instrument === 'guitar') lettering(g, measure.chord.replace('#', '♯').replace('b', '♭'), left + .65 * s, markY - (numbers ? 2 : 1.6) * s, s * 2.6);
    drawMeasure(g, measure, { xAt, y, s, state, beat, spb, color, computer, yForMark: markY + .45 * s, meter, instrument, minHead });
  }
  line(g, right, y - 8 * s, right, y, INK, .29 * s);
  return playhead;
}

// 조표와 박자표는 고정하고 모든 파트가 같은 박 속도로 흘러가요.
export function scrollingStaff(g, measures, layout) {
  const { x, start, right, y, s, meter, instrument, beat, beatW, scrollBeat, leftBar, rightBar, numbers } = layout;
  const base = start + 5 - scrollBeat * beatW;
  const current = measures[Math.floor(beat / meter)];
  staffLines(g, x, right, y, s);
  signature(g, x, y, s, meter, instrument, current.key);
  line(g, start, y - 8 * s, start, y, '#9c7e5d', .2 * s);
  g.save();
  g.beginPath();
  g.rect(start + 1, y - 18.5 * s, right - start - 1, 23 * s);
  g.clip();
  for (let i = leftBar; i <= rightBar; i++) {
    const measure = measures[i];
    const left = base + measure.index * meter * beatW;
    const xAt = (at) => left + (at + .42) * beatW;
    line(g, left, y - 8 * s, left, y, STAFF, s * .2);
    if (numbers) lettering(g, measure.index + 1, left + s * .4, y - 11.3 * s, s * 2.1, '#795846');
    const markY = y - 13.3 * s;
    if (instrument === 'guitar') lettering(g, measure.chord.replace('#', '♯').replace('b', '♭'), left + .65 * s, markY - 2.2 * s, s * 2.6);
    drawMeasure(g, measure, { ...layout, xAt, yForMark: markY + .5 * s });
    if (i === measures.length - 1) {
      const end = left + (meter + .42) * beatW;
      line(g, end - 5, y - 8 * s, end - 5, y, INK, s * .19);
      line(g, end, y - 8 * s, end, y, INK, s * .44);
    }
  }
  g.restore();
}
