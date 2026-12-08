import { ITEMS } from './items.js';

export const timeText = seconds => {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${(seconds - minutes * 60).toFixed(2).padStart(5, '0')}`;
};

export function viewBoxes(count) {
  if (count === 1) return [[0,0,1,1]];
  if (count === 2) return [[0,0,.5,1],[.5,0,.5,1]];
  if (count === 3) return [[0,0,.5,1],[.5,0,.5,.5],[.5,.5,.5,.5]];
  return [[0,0,.5,.5],[.5,0,.5,.5],[0,.5,.5,.5],[.5,.5,.5,.5]];
}

export function createHud(parent, views, track, race) {
  const bounds = [Math.min(...track.x),Math.min(...track.z),Math.max(...track.x),Math.max(...track.z)];
  const width = bounds[2] - bounds[0], height = bounds[3] - bounds[1];
  const scale = 74 / Math.max(width,height);
  const coord = (x,z) => [46 + (x - bounds[0] - width / 2) * scale,46 + (z - bounds[1] - height / 2) * scale];
  const route = Array.from(track.x, (x,i) => coord(x,track.z[i]).map(n => n.toFixed(1)).join(' ')).join('L');
  const start = coord(track.x[0],track.z[0]);
  const boxes = viewBoxes(views.length);
  for (const [i, racer] of views.entries()) {
    const panel = document.createElement('section');
    const [x,y,w,h] = boxes[i];
    racer.box = boxes[i];
    panel.className = 'kart-hud';
    Object.assign(panel.style, {
      left: `${x*100}%`,top: `${y*100}%`,width: `${w*100}%`,height: `${h*100}%`
    });
    panel.style.setProperty('--slot',racer.color);
    panel.innerHTML = `<div class="kart-rank"><strong data-field="rank"></strong><div><span data-field="name"></span><small data-field="lap"></small></div></div>
      <div class="kart-item"><b data-field="glyph"></b><span data-field="item"></span></div>
      <div class="kart-gauge"><strong data-field="speed"></strong><small>km/h</small></div>
      <div class="kart-map"><svg viewBox="0 0 92 92" role="img" aria-label="코스 지도">
      <path d="M${route}Z" fill="none" stroke="#131923" stroke-width="7"/>
      <path d="M${route}Z" fill="none" stroke="#a1adbd" stroke-width="2.4"/>
      <circle cx="${start[0]}" cy="${start[1]}" r="3.8" fill="white"/>
      ${race.racers.filter(r => r !== racer).concat(racer).map(r =>
        `<circle data-number="${r.number}" r="${r === racer ? 4.6 : 3}" fill="${r.color}" stroke="#172129" stroke-width="1.1"/>`).join('')}
      </svg></div>
      <div class="kart-feedback" data-field="note"></div><div class="kart-haze"></div><div class="kart-wind"></div>`;
    const fields = Object.fromEntries([...panel.querySelectorAll('[data-field]')].map(el => [el.dataset.field,el]));
    const dots = Array.from(panel.querySelectorAll('[data-number]'));
    fields.name.textContent = racer.name;
    racer.hud = { panel, fields, dots };
    parent.append(panel);
  }

  function update() {
    for (const racer of views) {
      const { panel, fields, dots } = racer.hud;
      const item = ITEMS[racer.item];
      fields.rank.textContent = `${race.ordered.indexOf(racer) + 1}위`;
      fields.lap.textContent = racer.finishedAt !== null ? timeText(racer.finishedAt) :
        `${Math.min(racer.laps + 1, race.laps)} / ${race.laps} 바퀴`;
      fields.glyph.textContent = item?.icon ?? '◇';
      fields.item.textContent = item?.name ?? '아이템 없음';
      fields.glyph.style.color = item?.color ?? '#b3b9c1';
      fields.speed.textContent = Math.round(Math.abs(racer.car.speed) * 3.6);
      const { car } = racer;
      fields.note.textContent = racer.noteUntil > race.elapsed ? racer.note : racer.offline > .5 && !racer.bot ?
        (racer.offline > 2 ? 'AI가 대신 달려요' : '폰 연결을 기다려요') :
        car.charge >= .55 ? '드리프트를 놓아 부스트해요' : '';
      panel.classList.toggle('mist', car.fog > 0);
      panel.classList.toggle('rush', car.boost > 0);
      for (const dot of dots) {
        const { car } = race.racers[Number(dot.dataset.number) - 1];
        const [x,z] = coord(car.x,car.z);
        dot.setAttribute('cx', x);
        dot.setAttribute('cy', z);
      }
    }
  }
  return { update };
}
