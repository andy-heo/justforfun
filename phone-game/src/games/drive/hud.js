import { ITEMS } from './items.js';
import { avatarIcon } from '../../platform/player-avatar.js';
import { viewLayout } from './view-layout.js';
import { timeText } from './standings.js';
import { courierDelta, courierProgress } from './courier.js';

export { timeText };

export function createHud(parent, views, track, race, accent) {
  parent.dataset.views = views.length;
  parent.style.setProperty('--course-accent',accent);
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
    Object.assign(panel.style, {
      left: `${x*100}%`,top: `${y*100}%`,width: `${w*100}%`,height: `${h*100}%`
    });
    panel.style.setProperty('--player-color',racer.color);
    panel.innerHTML = `<div class="kart-haze"></div><div class="kart-wind"></div>
      <div class="kart-boost-punch" data-field="punch" aria-hidden="true"></div>
      <div class="kart-hit-flash" data-field="flash" aria-hidden="true"></div>
      <div class="kart-rank"><div class="kart-place"><strong data-field="rank"></strong><span>/${race.racers.length}</span></div>
      <div class="kart-identity"><span data-field="name"></span><small data-field="lap"></small>
      <span class="kart-pips" data-field="pips" aria-hidden="true">${'<i></i>'.repeat(race.laps)}</span></div></div>
      <div class="kart-item" data-field="item"><b data-field="glyph" aria-hidden="true"></b></div>
      <div class="kart-gauge"><strong data-field="speed"></strong><small>km/h</small>${race.pace ? '<span class="kart-courier" data-field="courier"></span>' : ''}</div>
      ${views.length < 3 ? `<div class="kart-map"><svg viewBox="0 0 92 92" role="img" aria-label="코스 지도">
      <path class="kart-map-track" d="M${route}Z"/>
      ${branch ? `<path class="kart-map-shortcut" d="M${branch}"/>` : ''}
      <rect class="kart-map-start" x="${start[0]-3}" y="${start[1]-3}" width="6" height="6"/>
      ${race.pace ? '<circle data-field="courierDot" r="2.4" fill="#81ebf5" stroke="#193c58" stroke-width=".65"/>' : ''}
      ${race.courseHazards.map((_,i) => `<circle class="kart-map-hazard" data-hazard="${i}" r="2.4"/>`).join('')}
      ${race.racers.filter(r => r !== racer).concat(racer).map(r =>
        `<rect data-number="${r.number}" width="${r === racer ? 8 : 6}" height="${r === racer ? 8 : 6}" fill="${r.color}" stroke="var(--qa-shadow)" stroke-width="1.2"/>`).join('')}
      </svg></div>` : '<progress class="kart-mini-progress" data-field="progress" max="1" value="0" aria-label="경주 진행률"></progress>'}
      <div class="kart-feedback" data-field="note" role="status"></div>
      <div class="kart-local-finish" data-field="finish" hidden><strong></strong><span></span></div>
      <div class="kart-launch" data-field="launch" hidden><strong></strong><span></span><div><i></i></div></div>
      <div class="kart-clock" data-field="clock" hidden></div>`;
    const fields = Object.fromEntries([...panel.querySelectorAll('[data-field]')].map(el => [el.dataset.field,el]));
    const dots = Array.from(panel.querySelectorAll('[data-number]'));
    const obstacleDots = Array.from(panel.querySelectorAll('[data-hazard]'));
    fields.name.textContent = racer.name;
    fields.name.prepend(avatarIcon(racer.avatar));
    const tags = new Map();
    for (const rival of race.racers.filter(other => other !== racer)) {
      const tag = document.createElement('div');
      const position = document.createElement('b');
      tag.className = 'kart-tag';
      tag.style.setProperty('--rival-color',rival.color);
      tag.append(position,avatarIcon(rival.avatar),document.createTextNode(rival.name));
      tag.hidden = true;
      panel.append(tag);
      tags.set(rival,tag);
    }
    const reduced = matchMedia('(prefers-reduced-motion:reduce)').matches;
    function feedback(action) {
      if (action === 'hit') {
        fields.flash.animate([{ opacity:reduced ? .16 : .45 },{ opacity:0 }],{ duration:120, easing:'ease-out' });
      } else if (action === 'boost' && !reduced) {
        fields.punch.animate([
          { opacity:0, transform:'scale(.82)' },{ opacity:1, transform:'scale(1)',offset:.25 },
          { opacity:0, transform:'scale(1.14)' }
        ],{ duration:300, easing:'ease-out' });
        fields.speed.animate([{ transform:'translateX(-3px) skewX(-10deg)', letterSpacing:'.17em',color:'#a6efff' },
          { transform:'translateX(0)', letterSpacing:'0', color:'#fff8ed' }],{ duration:300,easing:'ease-out' });
      }
    }
    racer.hud = { panel, fields, dots, obstacleDots, tags, feedback, lastItem:null };
    parent.append(panel);
  }

  function update(remaining, phase, number, launch) {
    for (const racer of views) {
      const { panel, fields, dots, obstacleDots, tags } = racer.hud;
      const item = ITEMS[racer.item];
      const place = race.ordered.indexOf(racer) + 1;
      fields.rank.textContent = place;
      fields.lap.textContent = `LAP ${Math.min(racer.laps + 1, race.laps)} / ${race.laps}`;
      [...fields.pips.children].forEach((pip,i) => pip.dataset.state = i < racer.laps ? 'done' : i === racer.laps ? 'now' : '');
      fields.glyph.textContent = item?.icon ?? '◇';
      fields.item.setAttribute('aria-label',item?.name ?? '아이템 없음');
      fields.item.style.setProperty('--item',item?.color ?? '#fff');
      fields.item.classList.toggle('held',Boolean(item));
      if (racer.hud.lastItem !== item) {
        if (item) fields.item.animate([{ transform:'scale(.65)',filter:'brightness(2)' },{ transform:'scale(1.14)',offset:.65 },{ transform:'scale(1)' }],{ duration:330 });
        racer.hud.lastItem = item;
      }
      fields.speed.textContent = Math.round(Math.abs(racer.car.speed) * 3.6);
      if (fields.courier) {
        const delta = courierDelta(track,race.laps,race.pace,racer.finishedAt ?? race.elapsed,racer.progress);
        fields.courier.dataset.ahead = String(delta < 0 && racer.progress >= 0);
        fields.courier.textContent = racer.progress < 0 || phase === 'grid' ? `⚑ 배달차 ${timeText(race.pace)}` :
          racer.beatCourier ? '⚑ 배달차 추월!' : `⚑ ${delta >= 0 ? '+' : '−'}${Math.abs(delta).toFixed(1)}초`;
      }
      if (fields.courierDot) {
        const index = Math.floor(courierProgress(track,race.laps,race.pace,race.elapsed))%track.size;
        const [x,z] = coord(track.x[index],track.z[index]);
        fields.courierDot.style.display = race.elapsed < race.pace ? '' : 'none';
        fields.courierDot.setAttribute('cx',x);
        fields.courierDot.setAttribute('cy',z);
      }
      const { car } = racer;
      const hasNote = racer.noteUntil > race.elapsed;
      const disconnected = racer.offline > 2 && !racer.bot;
      const note = hasNote ? racer.note : disconnected ? 'AI가 대신 달려요' :
        car.charge >= .55 ? '드리프트를 놓아 부스트해요' : '';
      if (fields.note.textContent !== note) {
        fields.note.textContent = note;
        fields.note.dataset.tone = hasNote ? racer.noteTone : disconnected ? 'warning' : '';
      }
      panel.classList.toggle('mist', car.fog > 0);
      panel.style.setProperty('--wind',String(Math.min(.68,Math.max(0,(car.speed*3.6-113)/85))));
      panel.dataset.drift = car.charge >= 1.18 ? '3' : car.charge >= .8 ? '2' : car.charge >= .55 ? '1' : '';
      if (fields.progress) fields.progress.value = Math.max(0,racer.progress/(track.size*race.laps));
      fields.clock.hidden = remaining > 30 || phase !== '';
      fields.clock.textContent = `남은 시간 ${Math.ceil(remaining)}초`;
      fields.launch.hidden = phase !== 'grid' && phase !== 'go';
      fields.launch.dataset.live = String(launch || phase === 'go');
      fields.launch.firstElementChild.textContent = phase === 'go' ? 'GO!' : launch ? '지금!' : number;
      fields.launch.children[1].textContent = phase === 'go' ? '' : '빛이 차면 가속해요';
      fields.launch.style.setProperty('--rev',String(Math.min(1,Math.max(0,(race.elapsed+2.8)/2.16))));
      fields.finish.hidden = racer.finishedAt === null;
      if (!fields.finish.hidden) {
        fields.finish.firstElementChild.textContent = `${place}위`;
        fields.finish.lastElementChild.textContent = `${racer.name} · ${timeText(racer.finishedAt)}${racer.record ? ' · 신기록!' : ''}`;
      }
      for (const [rival,tag] of tags) tag.firstElementChild.textContent = race.ordered.indexOf(rival) + 1;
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
