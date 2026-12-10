import { buildNotation } from './engraving.js';
import { box, gradient, lettering, line, paper, scrollingStaff } from './score-ink.js';

const RIGHT = 1516;
const FULL = { x: 478, start: 574, beatW: 62, size: 7.05, top: 176, height: 653, first: 303, gap: 153 };
const STRIP = { x: 202, start: 264, beatW: 56, size: 3.55, top: 133, height: 256, first: 190, gap: 62 };

function mountPaper(g, layout, full) {
  const { top, height } = layout;
  box(g, 59, top + 10, 1482, height, 12, '#120b16af');
  box(g, 56, top - 3, 1488, height + 10, 10, gradient(g, 0, top, 0, top + height, ['#96704f', '#58372e', '#a47853']));
  paper(g, 62, top, 1476, height, 8);
  if (full) {
    box(g, 68, top + 22, 384, height - 48, 6, '#98705222');
    line(g, 451, top + 25, 451, top + height - 30, '#b08e69', 1.5);
  }
}

export function createConductor(chart) {
  const parts = Object.fromEntries(Object.keys(chart.parts).map((id) => [id, buildNotation(chart, id).measures]));
  return (g, view, full, paintPlayer) => {
    const layout = full ? FULL : STRIP;
    const { x, start, beatW, size: s, first, gap, top, height } = layout;
    const meter = chart.beatsPerBar;
    const beat = Math.max(0, Math.min(chart.bars * meter - .001, view.t / chart.spb));
    const bar = Math.floor(beat / meter);
    const scrollBeat = Math.max(0, beat - (full ? 3.1 : 3.8));
    const leftBar = Math.floor(scrollBeat / meter);
    const rightBar = Math.min(chart.bars - 1, Math.floor((scrollBeat + (RIGHT - start) / beatW) / meter));
    const playhead = start + 5 + (beat - scrollBeat + .42) * beatW;
    mountPaper(g, layout, full);
    if (full) {
      lettering(g, view.clean ? '총보  ·  ' + chart.song.title : '총보', 85, 191, 21, '#633f34');
      lettering(g, '♩ = ' + chart.song.bpm, 481, 191, 20, '#633f34');
      lettering(g, (bar + 1) + ' / ' + chart.bars, RIGHT, 191, 19, '#633f34', 'right');
    } else {
      lettering(g, '♩ = ' + chart.song.bpm, 84, 377, 15, '#78573e');
    }

    for (const [i, part] of view.parts.entries()) {
      const instrument = part.inst.id;
      const y = first + i * gap;
      const color = part.owner?.color ?? '#b39570';
      if (i) line(g, 80, y - gap + (full ? 41 : 13), RIGHT, y - gap + (full ? 41 : 13), '#a5805b45', 1);
      if (full) {
        paintPlayer(g, view, part, i, 373, y + 27, .45, true);
        if (view.clean) {
          box(g, 92, y - 75, 5, 51, 2, color);
          lettering(g, part.inst.name, 109, y - 62, 26);
          lettering(g, '♪', 109, y - 26, 19, '#78573e');
        }
      } else {
        box(g, 84, y - 32, 5, 28, 2, color);
        lettering(g, part.inst.name, 98, y - 19, 22);
      }
      scrollingStaff(g, parts[instrument], {
        x, start, right: RIGHT, y, s, meter, instrument, beat, beatW, scrollBeat, leftBar, rightBar, spb: chart.spb,
        state: part.judge.state, color, computer: part.computer, numbers: i === 0, minHead: full ? 9.9 : 5.2,
        action: part.action, now: view.now
      });
    }
    line(g, x, first - 8 * s, x, first + gap * 3, '#765747', full ? 2 : 1.2);
    if (view.t < 0) return;
    const topOfLine = top + (full ? 33 : 9);
    line(g, playhead + 1, topOfLine + 5, playhead + 1, top + height - 9, '#fff6d5a8', 4);
    line(g, playhead, topOfLine + 5, playhead, top + height - 9, '#9e3549bc', full ? 2.5 : 2);
    g.fillStyle = '#9d3041';
    g.beginPath();
    g.moveTo(playhead - 7, topOfLine); g.lineTo(playhead + 7, topOfLine); g.lineTo(playhead, topOfLine + 9); g.fill();
  };
}
