export const nicknameLimit = 8;

export function cleanNickname(value) {
  if (typeof value !== 'string') return '';
  const text = value.normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').trim();
  return Array.from(text).slice(0, nicknameLimit).join('').trimEnd();
}

export function readNickname() {
  try { return cleanNickname(localStorage.getItem('quest-nickname')); } catch { return ''; }
}

export function saveNickname(value) {
  try { localStorage.setItem('quest-nickname', value); } catch {}
}

export const playerName = (nickname, user, slot) => nickname || user?.name || `P${slot}`;

export function roomDisplayNames(players) {
  const slots = [...players].sort((a, b) => a.slot - b.slot || a.id - b.id);
  const bases = slots.map(({ nickname, user, slot }) => playerName(nickname, user, slot));
  const taken = new Set(bases);
  const seen = new Set();
  return new Map(slots.map(({ id, slot }, index) => {
    const base = bases[index];
    let name = base;
    if (seen.has(base)) {
      name = `${base} ·P${slot}`;
      while (taken.has(name)) name += '·';
      taken.add(name);
    }
    seen.add(base);
    return [id, name];
  }));
}
