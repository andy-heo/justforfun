import { createMinimap } from './display.js';
import { createTrack } from './track.js';
import { circuitFor } from './tuning.js';
import { venueImage } from './venue-art.js';
import '../../platform/pixel.css';
import './style.css';

export function createLobby(ctx) {
  const preview = document.createElement('section');
  preview.className = 'gp-track-preview pixel-ui pixel-panel';
  const map = document.createElement('canvas');
  map.width = 144;
  map.height = 98;
  const desc = document.createElement('div');
  const name = document.createElement('strong');
  const stats = document.createElement('small');
  const note = document.createElement('p');
  desc.append(name, stats, note);
  preview.append(map, desc);
  ctx.root.append(preview);
  function update({ track: id }) {
    const circuit = circuitFor(id);
    const track = createTrack(circuit.points);
    preview.style.setProperty('--gp-venue-preview', `url("${venueImage(circuit.id)}")`);
    map.setAttribute('aria-label', `${circuit.name} 서킷 지도`);
    createMinimap(track)(map, []);
    name.textContent = circuit.name;
    const climb = Math.round(Math.max(...track.heights) - Math.min(...track.heights));
    stats.textContent = `${circuit.profile} · ${(track.length / 1000).toFixed(2)} km${climb ? ` · 고저차 ${climb} m` : ''}`;
    note.textContent = circuit.note;
  }
  update(ctx.options);
  const unsubscribe = ctx.onOptions((options, changed) => {
    if (changed === 'track') update(options);
  });
  return { dispose() { unsubscribe(); preview.remove(); } };
}
