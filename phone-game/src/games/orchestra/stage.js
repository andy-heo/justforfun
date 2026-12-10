import { createConductor } from './conductor.js';
import { createBand } from './band.js';
import { drumSet, guitar, handbell, pianoKeys } from './instruments.js';
import backdropUrl from './assets/concert.webp';

export const W = 1600;
export const H = 900;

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

export function createStage(canvas) {
  const g = canvas.getContext('2d', { alpha: false });
  const backdrop = new Image();
  backdrop.src = backdropUrl;
  const conductors = new WeakMap();
  const { paintPlayer, paintBand } = createBand();
  let scale = 1;
  let lastFinale = -1;

  function resize(width, height) {
    const ratio = Math.min(1.5, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    scale = Math.min(canvas.width / W, canvas.height / H);
    lastFinale = -1;
  }

  function draw(view) {
    const finale = view.mode === 'finale';
    if (finale && lastFinale === view.finaleAt) return;
    lastFinale = finale ? view.finaleAt : -1;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#120e19';
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.setTransform(scale, 0, 0, scale, (canvas.width - W * scale) / 2, (canvas.height - H * scale) / 2);
    if (backdrop.complete && backdrop.naturalWidth) g.drawImage(backdrop, 0, 0, W, H);
    const full = view.display === 'score';
    if (view.hero) {
      g.save();
      g.translate(-W * .06, -89);
      g.scale(1.12, 1.12);
      paintBand(g, view);
      g.restore();
      return;
    }
    if (!full) paintBand(g, view);
    let conductor = conductors.get(view.chart);
    if (!conductor) {
      conductor = createConductor(view.chart);
      conductors.set(view.chart, conductor);
    }
    conductor(g, view, full, paintPlayer);
  }
  return { draw, resize };
}
