import { ITEMS } from './items.js';
import { viewLayout } from './view-layout.js';

export const timeText = seconds => {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${(seconds - minutes * 60).toFixed(2).padStart(5, '0')}`;
};

export function createHud(parent, views, track, race) {
  const bounds = [Math.min(...track.x),Math.min(...track.z),Math.max(...track.x),Math.max(...track.z)];
  const width = bounds[2] - bounds[0], height = bounds[3] - bounds[1];
  const scale = 74 / Math.max(width,height);
  const coord = (x,z) => [46 + (x - bounds[0] - width / 2) * scale,46 + (z - bounds[1] - height / 2) * scale];
  const route = Array.from(track.x, (x,i) => coord(x,track.z[i]).map(n => n.toFixed(1)).join(' ')).join('L');
  const shortcut = track.course.shortcut;
  const branch = shortcut ? Array.from({ length:Math.ceil((shortcut.end-shortcut.start)*track.size) },(_,i) => {
    const index = Math.floor(shortcut.start*track.size)+i;
    const offset = shortcut.side * (track.width + track.shortcutWidth(index,shortcut.side)*.5);
    return coord(...track.point(index,offset)).map(n => n.toFixed(1)).join(' ');
  }).join('L') : '';
  const start = coord(track.x[0],track.z[0]);
  const { boxes } = viewLayout('grid',views.length);
  for (const [i, racer] of views.entries()) {
    const panel = document.createElement('section');
    const [x,y,w,h] = boxes[i];
    panel.className = 'kart-hud';
    if (y + h === 1 && x > 0) panel.classList.add('kart-hud-center-gauge');
    if (y + h === 1 && x + w < 1) panel.classList.add('kart-hud-center-map');
    Object.assign(panel.style, {
      left: `${x*100}%`,top: `${y*100}%`,width: `${w*100}%`,height: `${h*100}%`
    });
    panel.style.setProperty('--player-color',racer.color);
    panel.innerHTML = `<div class="kart-rank pixel-panel"><strong data-field="rank"></strong>
      <div><span class="pixel-badge pixel-player"><span data-field="name"></span></span><small data-field="lap"></small></div></div>
      <div class="kart-item pixel-badge"><b data-field="glyph" aria-hidden="true"></b><span data-field="item"></span></div>
      <div class="kart-gauge pixel-panel"><strong data-field="speed"></strong><small>km/h</small></div>
      <div class="kart-map pixel-panel"><svg viewBox="0 0 92 92" role="img" aria-label="코스 지도">
      <path class="kart-map-track" d="M${route}Z"/>
      ${branch ? `<path class="kart-map-shortcut" d="M${branch}"/>` : ''}
      <rect class="kart-map-start" x="${start[0]-3}" y="${start[1]-3}" width="6" height="6"/>
      ${race.courseHazards.map((_,i) => `<circle class="kart-map-hazard" data-hazard="${i}" r="2.4"/>`).join('')}
      ${race.racers.filter(r => r !== racer).concat(racer).map(r =>
        `<rect data-number="${r.number}" width="${r === racer ? 8 : 6}" height="${r === racer ? 8 : 6}" fill="${r.color}" stroke="var(--qa-shadow)" stroke-width="1.2"/>`).join('')}
      </svg></div>
      <div class="kart-feedback pixel-toast" data-field="note" role="status"></div><div class="kart-haze"></div><div class="kart-wind"></div>`;
    const fields = Object.fromEntries([...panel.querySelectorAll('[data-field]')].map(el => [el.dataset.field,el]));
    const dots = Array.from(panel.querySelectorAll('[data-number]'));
    const obstacleDots = Array.from(panel.querySelectorAll('[data-hazard]'));
    fields.name.textContent = racer.name;
    racer.hud = { panel, fields, dots, obstacleDots };
    parent.append(panel);
  }

  function update() {
    for (const racer of views) {
      const { panel, fields, dots, obstacleDots } = racer.hud;
      const item = ITEMS[racer.item];
      fields.rank.textContent = `${race.ordered.indexOf(racer) + 1}위`;
      fields.lap.textContent = racer.finishedAt !== null ? timeText(racer.finishedAt) :
        `${Math.min(racer.laps + 1, race.laps)} / ${race.laps} 바퀴`;
      fields.glyph.textContent = item?.icon ?? '◇';
      fields.item.textContent = item?.name ?? '아이템 없음';
      fields.glyph.style.color = item?.color ?? 'var(--qa-muted)';
      fields.speed.textContent = Math.round(Math.abs(racer.car.speed) * 3.6);
      const { car } = racer;
      const hasNote = racer.noteUntil > race.elapsed;
      const disconnected = racer.offline > .5 && !racer.bot;
      const note = hasNote ? racer.note : disconnected ?
        (racer.offline > 2 ? 'AI가 대신 달려요' : '폰 연결을 기다려요') :
        car.charge >= .55 ? '드리프트를 놓아 부스트해요' : '';
      if (fields.note.textContent !== note) {
        fields.note.textContent = note;
        fields.note.dataset.tone = hasNote ? racer.noteTone : disconnected ? 'warning' : '';
      }
      panel.classList.toggle('mist', car.fog > 0);
      panel.classList.toggle('rush', car.boost > 0);
      for (const [i,dot] of obstacleDots.entries()) {
        const hazard = race.courseHazards[i];
        const [x,z] = coord(hazard.x,hazard.z);
        dot.style.display = hazard.active || hazard.warning ? '' : 'none';
        dot.setAttribute('cx',x);
        dot.setAttribute('cy',z);
      }
      for (const dot of dots) {
        const { car } = race.racers[Number(dot.dataset.number) - 1];
        const [x,z] = coord(car.x,car.z);
        const offset = Number(dot.getAttribute('width')) / 2;
        dot.setAttribute('x', Math.round(x) - offset);
        dot.setAttribute('y', Math.round(z) - offset);
      }
    }
  }
  return { update };
}
