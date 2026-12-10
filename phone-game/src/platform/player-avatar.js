import { element } from './ui.js';

const sprites = {
  fox: ['🦊', '여우', '용감한 여우'],
  cat: ['🐱', '고양이', '별빛 고양이'],
  frog: ['🐸', '개구리', '깡총 개구리'],
  bear: ['🐻', '곰', '든든한 곰'],
  rabbit: ['🐰', '토끼', '번개 토끼'],
  owl: ['🦉', '부엉이', '달빛 부엉이'],
  panda: ['🐼', '판다', '구름 판다'],
  penguin: ['🐧', '펭귄', '꼬마 펭귄']
};

export const avatars = Object.keys(sprites);
export const avatarForSlot = (slot) => avatars[(slot - 1) % avatars.length] ?? avatars[0];
export const validAvatar = (id) => Object.hasOwn(sprites, id);
export const avatarLabel = (id) => sprites[id]?.[1] ?? sprites.fox[1];
export const randomName = (id) => sprites[id]?.[2] ?? sprites.fox[2];

export function avatarIcon(id, className = '') {
  const icon = element('span', ['room-avatar', className].filter(Boolean).join(' '), sprites[id]?.[0] ?? sprites.fox[0]);
  icon.setAttribute('aria-hidden', 'true');
  return icon;
}
