import { element } from './ui.js';

const sprites = {
  fox: ['여우', '용감한 여우'],
  cat: ['고양이', '별빛 고양이'],
  frog: ['개구리', '깡총 개구리'],
  bear: ['곰', '든든한 곰'],
  rabbit: ['토끼', '번개 토끼'],
  owl: ['부엉이', '달빛 부엉이'],
  panda: ['판다', '구름 판다'],
  penguin: ['펭귄', '꼬마 펭귄']
};

export const avatars = Object.keys(sprites);
export const avatarForSlot = (slot) => avatars[(slot - 1) % avatars.length] ?? avatars[0];
export const validAvatar = (id) => Object.hasOwn(sprites, id);
export const avatarLabel = (id) => sprites[id]?.[0] ?? sprites.fox[0];
export const randomName = (id) => sprites[id]?.[1] ?? sprites.fox[1];

export function assignRoomAvatars(players) {
  const occupied = new Set();
  const automatic = [];
  for (const player of players) {
    if (validAvatar(player.avatarChoice)) occupied.add(player.avatarChoice);
    else automatic.push(player);
  }

  const unassigned = [];
  for (const player of automatic) {
    if (validAvatar(player.defaultAvatar) && !occupied.has(player.defaultAvatar)) occupied.add(player.defaultAvatar);
    else unassigned.push(player);
  }
  for (const player of unassigned) {
    const preferred = avatarForSlot(player.slot);
    player.defaultAvatar = occupied.has(preferred) ? avatars.find((id) => !occupied.has(id)) : preferred;
    occupied.add(player.defaultAvatar);
  }
}

export function avatarIcon(id, className = '') {
  const icon = element('span', ['room-avatar', className].filter(Boolean).join(' '));
  icon.setAttribute('aria-hidden', 'true');
  Object.assign(icon.style, {
    display: 'inline-flex', inlineSize: 'var(--room-avatar-size, 1.5em)', blockSize: 'var(--room-avatar-size, 1.5em)',
    flex: 'none', verticalAlign: 'middle'
  });
  const img = element('img');
  const avatar = validAvatar(id) ? id : 'fox';
  img.src = new URL(`./assets/avatars/${avatar}.webp`, import.meta.url).href;
  img.alt = '';
  img.decoding = 'async';
  Object.assign(img.style, { display: 'block', inlineSize: '100%', blockSize: '100%', objectFit: 'cover' });
  icon.append(img);
  return icon;
}
