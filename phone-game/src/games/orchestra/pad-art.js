import { buildNotation, scorePages } from './engraving.js';
import { drumSet, ellipse, guitar, handbell } from './instruments.js';
import { PIANO_COLORS as LANES } from './concert.js';
import { box, gradient, line, paper, staff, strumMark } from './score-ink.js';

const DRUM = [
  { name: '하이햇', color: '#ffdf94' }, { name: '스네어', color: '#ffa49f' },
  { name: '킥', color: '#a9cbfb' }, { name: '탐', color: '#e4b2f2' }
];
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

function noteShape(g, x, y, size, fill) {
  g.save(); g.translate(x, y); g.rotate(-.29);
  ellipse(g, 0, 0, size, size * .67, fill);
  g.restore();
  line(g, x + size * .84, y - size * .27, x + size * .84, y - size * 2.4, fill, size * .15);
}

export function createPadArt(chart, instrument) {
  const css = getComputedStyle(document.documentElement);
  const token = (name) => css.getPropertyValue('--qa-' + name).trim();
  const font = token('font');
  const edge = token('edge');
  const recessed = token('recessed');
  const ink = token('ink');
  const shadow = token('shadow');
  const gold = token('gold');
  const sky = token('sky');
  const notation = buildNotation(chart, instrument);
  const pages = scorePages(notation, 2);
  const notes = chart.parts[instrument];

  function label(g, text, x, y, width, height, size, fill, background = recessed, border = edge) {
    g.fillStyle = shadow;
    g.fillRect(x - width / 2 + 2, y - height / 2 + 3, width, height);
    g.fillStyle = border;
    g.fillRect(x - width / 2, y - height / 2, width, height);
    g.fillStyle = background;
    g.fillRect(x - width / 2 + 2, y - height / 2 + 2, width - 4, height - 4);
    g.font = '700 ' + size + 'px ' + font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = fill;
    g.fillText(text, x, y + 1, width - 8);
  }

  function drawKeys(g, width, top, height, power) {
    const lane = width / 4;
    box(g, 0, top - 8, width, height + 9, 4, '#1f1829');
    LANES.forEach((color, i) => {
      const x = lane * i + 3;
      const y = top + 4 + power[i] * 5;
      const size = lane - 6;
      box(g, x, y + 5, size, height - 9, 6, '#100c19');
      box(g, x, y, size, height - 11, 6, gradient(g, x, y, x + size, y + height, ['#f8edcc', color, color, '#746079']));
      box(g, x + 5, y + 6, size - 10, 4, 2, '#fff7d8b0');
      if (power[i]) box(g, x + 3, y + 3, size - 6, height - 18, 5, '#fff9e872');
      label(g, String(i + 1), x + size / 2, y + height - 35, 28, 26, 18, ink);
    });
  }

  return (g, view) => {
    const { w, h, hud, t, time, judge, flashes, ripple, holds, pointers, swing, color, bellSwing } = view;
    const beat = clamp(t / chart.spb, 0, chart.bars * chart.beatsPerBar - .001);
    const page = pages.findLast((measures) => measures[0].index * chart.beatsPerBar <= beat);
    const compact = Math.min(1, (h - hud) / 515, w / 360);
    const stripH = 115 * compact;
    const top = hud + stripH + 13;
    const bottom = hud + stripH - (instrument === 'guitar' ? 26 : 18) * compact;
    paper(g, 8, hud + 8, w - 16, stripH, 8);
    const px = staff(g, page, {
      x: 18, right: w - 17, y: bottom, s: Math.min((instrument === 'guitar' ? 3.65 : 4.25) * compact, w / 86), meter: chart.beatsPerBar,
      instrument, beat, spb: chart.spb, state: judge.state, color, numbers: true
    });
    if (t >= 0 && px <= w - 17) {
      line(g, px, hud + 14, px, bottom + 7, '#b54250aa', 1.25);
      ellipse(g, px, hud + 15, 2.4, 2.4, '#ac3c47');
    }
    const hit = (lane, life) => {
      const flash = flashes.findLast((item) => item.lane === lane);
      const at = Math.max(flash?.at ?? -10, ripple?.lane === lane ? ripple.at : -10);
      return time - at <= .125 ? 1 : clamp(1 - (time - at - .125) / life);
    };
    const visible = (note, look) => {
      const f = (note.t - t) / look;
      if (f > 1 || f < -.20 || note.auto || judge.state[note.i] === 1 || judge.state[note.i] >= 3) return null;
      return { f, missed: judge.state[note.i] === 2 };
    };
    const bodyTop = top + 5;
    if (instrument === 'piano') {
      const keyH = Math.min((h - top) * .45, 148);
      const strike = h - keyH - 1;
      const laneW = w / 4;
      for (const [i, lane] of LANES.entries()) {
        g.fillStyle = lane + (i % 2 ? '15' : '1b');
        g.fillRect(i * laneW, bodyTop, laneW - 1, strike - bodyTop);
        line(g, i * laneW + .5, bodyTop, i * laneW + .5, strike, lane + '58', 1.5);
        g.save();
        g.globalAlpha = .36 * hit(i, .22);
        g.fillStyle = gradient(g, 0, strike, 0, bodyTop, [lane, '#ffffff00']);
        g.fillRect(i * laneW + 2, bodyTop, laneW - 4, strike - bodyTop);
        g.restore();
      }
      g.save();
      g.beginPath(); g.rect(0, bodyTop, w, strike - bodyTop + 5); g.clip();
      for (const note of notes) {
        const hold = holds.get(note.i);
        const cue = hold ? { f: 0, missed: false } : visible(note, chart.difficulty.look);
        if (!cue) continue;
        const x = (note.lane + .5) * laneW;
        const y = strike - cue.f * (strike - bodyTop);
        const paint = cue.missed ? '#9c7777' : LANES[note.lane];
        const length = (hold ? hold.end - t : note.dur) / chart.difficulty.look * (strike - bodyTop);
        g.globalAlpha = cue.missed ? .30 : 1;
        if (note.hold && length > 0) {
          box(g, x - laneW * .145, y - length, laneW * .29, length + 1, 7,
            gradient(g, 0, y - length, 0, y, ['#302333', paint]));
        }
        if (!hold) {
          g.shadowColor = paint;
          g.shadowBlur = 13;
          noteShape(g, x, y - 3, Math.min(15, laneW * .22), paint);
          g.shadowBlur = 0;
        }
      }
      g.restore();
      drawKeys(g, w, strike, keyH, LANES.map((_, i) => [...pointers.values()].some(({ lane }) => i === lane) ? 1 : hit(i, .25)));
    } else if (instrument === 'drum') {
      const pulse = notes.findLast((note) => note.voice === 'crash' && note.t <= t);
      const crash = pulse ? clamp(1 - (t - pulse.t) / .69) : 0;
      const split = hud + (h - hud) / 2;
      const centers = drumSet(g, w, bodyTop, split, h, DRUM.map((_, i) => hit(i, .22)), crash);
      line(g, w / 2, bodyTop, w / 2, h, '#a592a95a', 1.5);
      line(g, 0, split, w, split, '#a592a95a', 1.5);
      for (const [i, p] of centers.entries()) {
        const strength = hit(i, .22);
        g.strokeStyle = ripple?.lane === i && time - ripple.at < .25 ? '#ebd6db' : DRUM[i].color;
        g.globalAlpha = .24 + strength * .66;
        g.lineWidth = 2 + strength * 5;
        g.beginPath(); g.ellipse(p.x, p.y, p.rx * 1.03, p.ry * 1.05, 0, 0, Math.PI * 2); g.stroke();
        g.globalAlpha = 1;
      }
      g.save();
      g.beginPath(); g.rect(0, bodyTop, w, h - bodyTop); g.clip();
      for (const note of notes) {
        const cue = visible(note, 1.25);
        if (!cue || note.lane < 0) continue;
        const { x, y, rx, ry } = centers[note.lane];
        const f = Math.max(0, cue.f);
        const paint = cue.missed ? '#ed8b9b' : DRUM[note.lane].color;
        const expansion = 1.04 + f * .39;
        g.globalAlpha = cue.missed ? .22 : 1 - f * .76;
        g.shadowColor = paint;
        g.shadowBlur = 13 * (1 - f);
        g.strokeStyle = paint;
        g.setLineDash(cue.missed ? [6, 5] : []);
        g.lineWidth = 2 + 5 * (1 - f);
        g.beginPath(); g.ellipse(x, y, rx * expansion, ry * expansion, 0, 0, Math.PI * 2); g.stroke();
      }
      g.restore();
      centers.forEach(({ x, y, ry }, i) => {
        const labelY = y + ry * .78 + 3;
        label(g, DRUM[i].name, x, labelY + 2, 62, 22, 12, ink);
      });
    } else if (instrument === 'guitar') {
      const wobble = swing ? clamp(1 - (time - swing.at) / .46) : 0;
      const { cy, radius } = guitar(g, w * .5, bodyTop, h - 21, Math.min(w * .95, (h - top) * .67), time, wobble);
      label(g, page.findLast((bar) => beat >= bar.index * chart.beatsPerBar).chord.replace('#', '♯'),
        w * .115, bodyTop + 32 * compact, 54 * compact, 38 * compact, 22 * compact, gold);
      const cueX = w * .82;
      line(g, cueX, bodyTop + 9, cueX, cy, '#ead8b061', 1);
      line(g, w / 2 + radius * .36, cy, cueX + 24, cy, wobble ? color : '#f9deb8', 2);
      g.save();
      g.beginPath(); g.rect(0, bodyTop, w, h - bodyTop); g.clip();
      for (const note of notes) {
        const cue = visible(note, chart.difficulty.look);
        if (!cue) continue;
        const y = cy - cue.f * (cy - bodyTop);
        const paint = note.dir === 'D' ? gold : sky;
        g.globalAlpha = cue.missed ? .32 : 1;
        label(g, note.dir === 'D' ? '아래' : '위', cueX, y, 66, 30, 13, shadow, paint, ink);
        strumMark(g, note.dir, cueX - 23, y, 7, shadow);
      }
      g.restore();
    } else {
      const cx = w / 2;
      const size = Math.min(w * .65, (h - top) * .63);
      const y = Math.min(h - size * 1.05 - 39, top + (h - top) * .29);
      const age = Math.min(.65, time - bellSwing);
      const angle = Math.sin(age * 26) * .47 * clamp(1 - age / .65);
      ellipse(g, cx, y + size * 1.04, size * .44, size * .066, '#110b13aa');
      handbell(g, cx, y, size, angle);
      const strikeY = y + size * .78;
      g.save();
      g.beginPath(); g.rect(0, bodyTop, w, h - bodyTop); g.clip();
      for (const note of notes) {
        const cue = visible(note, chart.difficulty.look);
        if (!cue) continue;
        const f = Math.max(0, cue.f);
        const r = size * (.43 + .18 * f);
        const cueY = strikeY - f * (strikeY - bodyTop);
        g.globalAlpha = cue.missed ? .23 : 1 - f * .7;
        g.strokeStyle = '#ffe5a8';
        g.lineWidth = 2 + 3.5 * (1 - f);
        g.shadowColor = '#ffc568';
        g.shadowBlur = 11 * (1 - f);
        g.beginPath(); g.ellipse(cx, cueY, r, r * (.27 + .13 * f), 0, 0, Math.PI * 2); g.stroke();
      }
      g.restore();
    }
  };
}
