import cover from './cover.webp';
import portraits from './assets/characters.webp';
import { avatarIcon } from '../../platform/player-avatar.js';
import { nameOf } from './broadcast.js';
import './style.css';

export function lobbyCard(ctx, photo, instruction, labels = {}) {
  const root = document.createElement('section');
  root.className = 'party-lobby pixel-panel';
  const image = document.createElement('img');
  image.alt = '';
  image.src = photo;
  const content = document.createElement('div');
  const hint = document.createElement('p');
  hint.textContent = instruction;
  const roster = document.createElement('div');
  content.append(hint, roster);
  root.append(image, content);
  ctx.root.append(root);
  let last = '';
  function update() {
    const players = ctx.players ?? [];
    const key = JSON.stringify(players.map(p => [p.slot, p.role, nameOf(p)]));
    if (key === last) return;
    last = key;
    roster.replaceChildren();
    for (const p of players) {
      const card = document.createElement('span');
      const portrait = document.createElement('i');
      portrait.style.backgroundImage = 'url("' + portraits + '")';
      portrait.style.backgroundPosition = ((Math.max(1,p.slot)-1)/3*100) + '% 0';
      card.style.borderColor = p.color;
      card.append(portrait);
      if (p.avatar) card.append(avatarIcon(p.avatar));
      card.append(nameOf(p) + (labels[p.role] ? ' · ' + labels[p.role] : ''));
      roster.append(card);
    }
  }
  update();
  const refresh = setInterval(update, 400);
  return { dispose() { clearInterval(refresh); root.remove(); } };
}

export function createLobby(ctx) {
  return lobbyCard(ctx, cover, '술래가 등을 보이면 달려요. 돌아보면 얼음! 5 m마다 다시 시작하는 표지가 있어요.', { tagger: '술래', runner: '달리기' });
}
