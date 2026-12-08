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
