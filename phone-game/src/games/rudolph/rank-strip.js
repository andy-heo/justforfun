import { avatarIcon } from '../../platform/player-avatar.js';
import { clockText } from './run.js';
import { healthMeter, paintHearts } from './ui.js';

const SWAP_MS = 150;

export function makeRankStrip(board, racers) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const slots = racers.map((_, index) => {
    const panel = document.createElement('section');
    panel.className = 'rd-lane pixel-panel';
    panel.dataset.rank = String(index + 1);
    const rank = racers.length > 1 ? `${index + 1}위` : '';
    panel.innerHTML = `<span class="rd-place">${rank}</span><div class="rd-lane-main"><div class="rd-identity"><strong></strong></div>${healthMeter}<small></small></div>`;
    board.append(panel);
    return {
      panel, name: panel.querySelector('strong'), meter: panel.querySelector('progress'),
      note: panel.querySelector('small'), avatar: null, racer: null
    };
  });
  let shown = racers;
  let swap = null;

  function render(ranking, clock, now) {
    const changed = ranking.some((racer, index) => racer !== shown[index]);
    if (reducedMotion.matches) {
      shown = ranking;
      swap = null;
    } else if (!swap && changed) {
      swap = { started: now, before: shown, applied: false };
    }
    let opacity = 1;
    if (swap) {
      const progress = (now - swap.started) / SWAP_MS;
      if (progress >= .5 && !swap.applied) {
        // Rebind every changed slot in one frame. Card backgrounds, borders and ranks never move.
        shown = ranking;
        swap.applied = true;
      }
      if (progress >= 1) swap = null;
      else opacity = .64 + .36 * Math.abs(2 * progress - 1);
    }
    for (const [index, slot] of slots.entries()) {
      const { panel, meter, name, note } = slot;
      const racer = shown[index];
      const { player, runner } = racer;
      const swapping = swap && swap.before[index] !== (swap.applied ? racer : ranking[index]);
      const tint = swapping ? opacity.toFixed(3) : '';
      if (panel.style.getPropertyValue('--rd-rank-opacity') !== tint) {
        panel.style.setProperty('--rd-rank-opacity', tint);
      }
      if (slot.racer !== racer) {
        slot.racer = racer;
        panel.dataset.racer = player.id;
        panel.style.setProperty('--player-color', player.color);
        name.textContent = player.name;
        slot.avatar?.remove();
        slot.avatar = avatarIcon(player.avatar);
        name.before(slot.avatar);
        for (const animation of meter.parentElement.getAnimations({ subtree: true })) animation.cancel();
        meter.value = runner.hearts;
        meter.parentElement.dataset.hearts = runner.hearts;
      } else {
        paintHearts(meter, runner.hearts);
      }
      const out = String(runner.ended !== null);
      if (panel.dataset.out !== out) panel.dataset.out = out;
      const impact = clock - runner.hitAt < .105;
      if (panel.hasAttribute('data-impact') !== impact) panel.toggleAttribute('data-impact', impact);
      const text = runner.ended === null ? `통과 ${runner.clears}` : clockText(runner.ended);
      if (note.textContent !== text) note.textContent = text;
    }
  }

  render(racers, 0, 0);
  return { render };
}
