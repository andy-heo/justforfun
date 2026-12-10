import { buildNotation } from './engraving.js';
import { box, gradient, lettering, line, paper, scrollingStaff } from './score-ink.js';

const RIGHT = 1516;
const FULL = { x: 478, start: 574, beatW: 62, size: 7.05, top: 176, height: 653, first: 303, gap: 153 };
const STAGE = { top: 133, height: 256, size: 5.45, first: 233, gap: 119 };
const COLUMNS = [
  { label: 91, x: 164, start: 232, right: 785 },
  { label: 835, x: 906, start: 974, right: RIGHT }
];

function mountPaper(g, { top, height }) {
  box(g, 59, top + 10, 1482, height, 12, '#120b16af');
  box(g, 56, top - 3, 1488, height + 10, 10, gradient(g, 0, top, 0, top + height, ['#96704f', '#58372e', '#a47853']));
  paper(g, 62, top, 1476, height, 8);
}

function marker(g, x, top, bottom, width) {
  line(g, x + 1, top + 5, x + 1, bottom, '#fff6d5a8', 4);
  line(g, x, top + 5, x, bottom, '#9e3549bc', width);
  g.fillStyle = '#9d3041';
  g.beginPath();
  g.moveTo(x - 7, top); g.lineTo(x + 7, top); g.lineTo(x, top + 9); g.fill();
}

export function createConductor(chart) {
  const parts = Object.fromEntries(Object.keys(chart.parts).map((id) => [id, buildNotation(chart, id).measures]));
  const meter = chart.beatsPerBar;
  const beats = chart.bars * meter;
  const beatOf = (time) => Math.max(0, Math.min(beats - .001, time / chart.spb));

  function drawPart(g, view, part, layout, color) {
    const instrument = part.inst.id;
    scrollingStaff(g, parts[instrument], {
      ...layout, meter, instrument, spb: chart.spb,
      state: part.judge.state, color, computer: part.computer, action: part.action, now: view.now
    });
  }

  function drawStageScore(g, view) {
    const { size: s, first, gap, top, height } = STAGE;
    const beat = beatOf(view.t);
    const bar = Math.floor(beat / meter);
    const leftBar = Math.min(bar, Math.max(0, chart.bars - 3));
    const rightBar = Math.min(leftBar + 2, chart.bars - 1);
    const scrollBeat = leftBar * meter;

    mountPaper(g, STAGE);
    box(g, 794, top + 7, 18, height - 14, 3, gradient(g, 794, 0, 812, 0, ['#ae896200', '#9c77564a', '#b18f6b00']));
    line(g, 803, top + 10, 803, top + height - 10, '#9c775670', 1);
    for (const [column, geometry] of COLUMNS.entries()) {
      const { label, x, start, right } = geometry;
      const beatW = (right - start - 10) / (3 * meter + .42);
      for (let row = 0; row < 2; row++) {
        const part = view.parts[column * 2 + row];
        const y = first + row * gap;
        const color = part.owner?.color ?? '#b39570';
        box(g, label - 12, y - 44, 4, 33, 2, color);
        lettering(g, part.inst.name, label, y - 27, 22);
        drawPart(g, view, part, {
          x, start, right, y, s, beat, beatW, scrollBeat, leftBar, rightBar, minHead: 9.9, numbers: row === 0
        }, color);
      }
      if (view.t >= 0) marker(g, start + 5 + (beat - scrollBeat + .42) * beatW, top + 17, top + height - 11, 2.25);
    }
  }

  return (g, view, full, paintPlayer) => {
    if (!full) {
      drawStageScore(g, view);
      return;
    }

    const { x, start, beatW, size: s, first, gap, top, height } = FULL;
    const beat = beatOf(view.t);
    const bar = Math.floor(beat / meter);
    const scrollLimit = Math.max(0, beats + .42 - (RIGHT - start - 11) / beatW);
    const scrollBeat = Math.min(scrollLimit, Math.max(0, beat - 3.1));
    const leftBar = Math.floor(scrollBeat / meter);
    const rightBar = Math.min(chart.bars - 1, Math.floor((scrollBeat + (RIGHT - start) / beatW) / meter));
    const playhead = start + 5 + (beat - scrollBeat + .42) * beatW;
    mountPaper(g, FULL);
    box(g, 68, top + 22, 384, height - 48, 6, '#98705222');
    line(g, 451, top + 25, 451, top + height - 30, '#b08e69', 1.5);
    lettering(g, view.clean ? '총보  ·  ' + chart.song.title : '총보', 85, 191, 21, '#633f34');
    lettering(g, '♩ = ' + chart.song.bpm, 481, 191, 20, '#633f34');
    lettering(g, (bar + 1) + ' / ' + chart.bars, RIGHT, 191, 19, '#633f34', 'right');

    for (const [i, part] of view.parts.entries()) {
      const y = first + i * gap;
      const color = part.owner?.color ?? '#b39570';
      if (i) line(g, 80, y - gap + 41, RIGHT, y - gap + 41, '#a5805b45', 1);
      paintPlayer(g, view, part, i, 373, y + 27, .45, true);
      if (view.clean) {
        box(g, 92, y - 75, 5, 51, 2, color);
        lettering(g, part.inst.name, 109, y - 62, 26);
        lettering(g, '♪', 109, y - 26, 19, '#78573e');
      }
      drawPart(g, view, part, {
        x, start, right: RIGHT, y, s, beat, beatW, scrollBeat, leftBar, rightBar, minHead: 9.9, numbers: i === 0
      }, color);
    }
    line(g, x, first - 8 * s, x, first + gap * 3, '#765747', 2);
    if (view.t >= 0) marker(g, playhead, top + 33, top + height - 9, 2.5);
  };
}
