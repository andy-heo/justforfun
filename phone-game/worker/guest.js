import { cleanNickname } from '../src/platform/player-name.js';

export const guestLifetime = 24 * 60 * 60 * 1000;
export const guestRateWindow = 60_000;
export const guestRateKey = 'guest-save-rate';
const english = /(?:fuck|shit|bitch|cunt|asshole|dickhead)/;
const korean = /(?:씨발|시발|씹|병신|개새끼|좆|꺼져|ᄉᄇ|ᄇᄉ)/;

export function parseGuestSave(body) {
  if (!body || typeof body !== 'object') return null;
  const { key, attempt, nickname } = body;
  if (typeof key !== 'string' || !/^[a-f0-9]{32}$/.test(key)) return null;
  if (typeof attempt !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(attempt)) return null;
  if (typeof nickname !== 'string' || nickname.length > 96) return null;
  const name = cleanNickname(nickname);
  if (!name || /^p[1-4]$/i.test(name.normalize('NFKC'))) return { error: 'nickname-required' };
  const compact = name.normalize('NFKC').toLowerCase().replace(/[^a-z\p{Script=Hangul}]/gu, '');
  if (english.test(compact) || korean.test(compact.normalize('NFC'))) return { error: 'nickname-blocked' };
  return { key, attempt, name };
}

export async function guestId(key) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function consumeGuestSave(storage, limit, now) {
  const recent = (storage.get(guestRateKey) ?? []).filter((at) => now - at < guestRateWindow);
  if (recent.length >= limit) return false;
  storage.put(guestRateKey, [...recent, now]);
  return true;
}
