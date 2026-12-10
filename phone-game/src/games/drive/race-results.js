import { avatarIcon } from '../../platform/player-avatar.js';
import cover from './cover.webp?url';
import { resultLine, resultNotes, timeText } from './standings.js';
import './race-results.css';

const storageKey = 'quest-spark-kart-results';
let observer;

function addText(parent,tag,className,text) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  parent.append(node);
  return node;
}

function createTable(summary,ownId) {
  const section = document.createElement('section');
  section.className = 'kart-result-board';
  addText(section,'h2','kart-result-title','전체 경기 순위');
  const list = addText(section,'ol','kart-result-rows','');
  for (const row of summary.rows) {
    const card = addText(list,'li','kart-result-row','');
    card.style.setProperty('--racer-color',row.color);
    if (row.place === 1 && row.time !== null) card.dataset.winner = '';
    if (row.id === ownId) card.dataset.own = '';
    addText(card,'strong','kart-result-place',`${row.place}위`);
    const name = addText(card,'div','kart-result-name','');
    name.append(avatarIcon(row.avatar),document.createTextNode(row.name));
    if (row.ai) addText(name,'small','kart-result-ai','AI');
    addText(card,'b','kart-result-time',row.time === null ? `미완주 · ${row.lap}/${summary.laps}바퀴` : timeText(row.time));
    const notes = resultNotes(row);
    if (notes) addText(card,'small','kart-result-notes',notes);
  }
  return section;
}

export function mountRaceResults(summary,ownId,{ store = true, recovering = false } = {}) {
  const root = document.querySelector('#scene-content,#pad-content');
  if (!root) return;
  if (store) try {
    sessionStorage.setItem(storageKey,JSON.stringify({ url:location.href, at:Date.now(), summary, ownId }));
  } catch {}
  observer?.disconnect();
  let mounted = false;
  const update = () => {
    if (root.dataset.scene !== 'results') {
      if (mounted) {
        observer.disconnect();
        root.classList.remove('kart-results-ready');
        try { sessionStorage.removeItem(storageKey); } catch {}
      }
      return;
    }
    const banner = root.querySelector('.game-banner');
    const title = banner?.querySelector('h1');
    if (!title || !banner.style.getPropertyValue('--scene-art').includes(cover) || root.querySelector('.kart-result-board')) return;
    const local = ownId == null ? summary.rows.filter(row => !row.ai) : summary.rows.filter(row => row.id === ownId);
    const winner = summary.rows[0];
    const heading = local.length === 1 ? resultLine(local[0],summary.laps) :
      winner.time === null ? `${winner.name} · 종료 시 선두` : `1위 · ${winner.name}`;
    mounted = true;
    root.classList.add('kart-results-ready');
    title.textContent = heading;
    banner.after(createTable(summary,ownId));
  };
  observer = new MutationObserver(update);
  observer.observe(root,{ childList:true, attributes:true, attributeFilter:['data-scene'] });
  if (recovering) {
    const connection = observer;
    setTimeout(() => { if (!mounted) connection.disconnect(); },8000);
  }
  queueMicrotask(update);
}

export function recoverRaceResults() {
  if (typeof document === 'undefined') return;
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey));
    if (saved?.url === location.href && Date.now()-saved.at < 600_000 && saved.summary?.rows?.length) {
      mountRaceResults(saved.summary,saved.ownId,{ store:false, recovering:true });
    }
  } catch {}
}
