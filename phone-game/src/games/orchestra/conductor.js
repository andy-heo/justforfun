import { buildNotation, scorePages } from './engraving.js';
import { box, gradient, lettering, line, paper, staff } from './score-ink.js';

const LEFT = 78;
const SCORE_X = 274;
const RIGHT = 1518;
const STAFF_Y = [310, 450, 592, 768];

export function createConductor(chart) {
  const sheets = Object.fromEntries(Object.keys(chart.parts).map((id) => [id, scorePages(buildNotation(chart, id), 4)]));
  const beatOf = (measures) => measures[0].index * chart.beatsPerBar;

  return (g, view) => {
    const beat = Math.min(chart.bars * chart.beatsPerBar - .001, Math.max(0, view.t / chart.spb));
    const page = sheets.piano.findLastIndex((measures) => beat >= beatOf(measures));
    g.save();
    g.shadowColor = 'rgba(7,2,4,.82)';
    g.shadowBlur = 42;
    g.shadowOffsetY = 22;
    box(g, 54, 163, 1492, 658, 12, '#30141c');
    g.restore();
    box(g, 55, 162, 1490, 655, 10, gradient(g, 55, 162, 55, 817, ['#dec3a0', '#8b5837']));
    paper(g, 52, 151, 1496, 655, 10);
    line(g, LEFT, 202, RIGHT, 202, '#b69571', 1);
    lettering(g, '총보', LEFT, 178, 23, '#65402e');
    lettering(g, '♩ = ' + chart.song.bpm, SCORE_X, 178, 23, '#65402e');
    lettering(g, (page + 1) + ' / ' + sheets.piano.length, RIGHT, 178, 20, '#65402e', 'right');

    let playhead = 0;
    for (const [i, part] of view.parts.entries()) {
      const y = STAFF_Y[i];
      const color = part.owner?.color ?? '#b1a18d';
      const played = part.score.perfect + part.score.good + part.score.miss;
      const player = part.sub ? '컴퓨터 대타' : part.owner?.name ?? '컴퓨터';
      box(g, LEFT, y - 70, 5, 74, 2, color);
      lettering(g, part.inst.name, LEFT + 17, y - 59, 28);
      lettering(g, player, LEFT + 17, y - 27, 17, '#795c48');
      if (part.owner) lettering(g, played ? '정확도 ' + Math.round(part.score.accuracy * 100) + '%' : '준비', LEFT + 17, y - 3, 17, '#795c48');
      if (part.pop && view.now - part.pop.at < .65) {
        const label = { perfect: '완벽!', good: '좋아요', miss: '놓쳤어요' }[part.pop.grade];
        lettering(g, label, SCORE_X - 22, y + 22, 17, part.pop.grade === 'miss' ? '#942a37' : '#41632d', 'right');
      }
      playhead = staff(g, sheets[part.inst.id][page], {
        x: SCORE_X, right: RIGHT, y, s: 6.7, meter: chart.beatsPerBar, instrument: part.inst.id,
        beat, spb: chart.spb, state: part.judge.state, color, computer: part.computer, numbers: i === 0
      });
    }
    line(g, SCORE_X, STAFF_Y[0] - 53.6, SCORE_X, STAFF_Y.at(-1), '#554032', 2.25);
    if (view.t >= 0 && playhead <= RIGHT) {
      g.fillStyle = '#a4373f';
      g.beginPath();
      g.moveTo(playhead - 7, 219);
      g.lineTo(playhead + 7, 219);
      g.lineTo(playhead, 231);
      g.fill();
      line(g, playhead, 231, playhead, 786, 'rgba(151,45,54,.49)', 2);
    }
  };
}
